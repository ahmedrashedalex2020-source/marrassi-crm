import React, { useEffect, useMemo, useState } from 'react';
import {
  Users,
  PhoneCall,
  Clock,
  CheckCircle2,
  Phone,
  MessageCircle,
  Facebook,
  Instagram,
  Megaphone,
  MapPin,
  Share2,
  X,
  Calendar,
  Check,
  UserPlus,
  Building2,
  AlertCircle,
  Save,
  Trash2,
  Info,
} from 'lucide-react';
import {
  Activity,
  Customer,
  LeadSource,
  LossReasonCode,
  PipelineStage,
  PriorityLevel,
  Task,
  User,
} from '../types/models';
import { useAuth } from '../context/AuthContext';
import { useCRM } from '../context/CRMContext';
import { DEFAULT_ROLE_PERMISSIONS, storageService } from '../services/storageService';
import { customerService } from '../services/customerService';
import {
  formatEgyptDate,
  generateUUID,
  getTodayISO,
  LOSS_REASON_LABELS,
  toTelUrl,
  toWhatsAppUrl,
} from '../utils/formatters';

type LeadFilterTab = 'all' | 'unassigned' | 'mine' | InterestStatus;

const LEAD_STATUS_OPTIONS: { value: PipelineStage; label: string }[] = [
  { value: 'new', label: 'جديد' },
  { value: 'contacted', label: 'تم التواصل' },
  { value: 'qualification', label: 'مهتم' },
  { value: 'quote', label: 'تم إرسال عرض' },
  { value: 'handed_to_odoo', label: 'تم التعاقد' },
  { value: 'lost', label: 'خاسر' },
];

const LOSS_REASON_CODES: LossReasonCode[] = [
  'price_higher',
  'bought_competitor',
  'not_serious',
  'product_unavailable',
  'quantity_mismatch',
  'delayed_response',
  'delivery_transport_issue',
  'project_postponed',
  'project_cancelled',
  'other',
];

function getSourceVisual(source: LeadSource, campaignName?: string): {
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
} {
  const camp = (campaignName ?? '').toLowerCase();
  if (camp.includes('إنستجرام') || camp.includes('انستجرام') || camp.includes('instagram')) {
    return { label: 'إنستجرام', Icon: Instagram };
  }
  switch (source) {
    case 'facebook_lead_form':
    case 'facebook_messenger':
      return { label: 'فيسبوك', Icon: Facebook };
    case 'meta_lead_ads':
      return { label: 'نموذج إعلان', Icon: Megaphone };
    case 'whatsapp':
      return { label: 'واتساب', Icon: MessageCircle };
    case 'inbound_call':
      return { label: 'مكالمة واردة', Icon: PhoneCall };
    case 'field_visit':
      return { label: 'زيارة ميدانية', Icon: MapPin };
    case 'referral':
      return { label: 'إحالة', Icon: Share2 };
    default:
      return { label: 'نموذج إعلان', Icon: Megaphone };
  }
}

type InterestStatus = 'following' | 'interested' | 'not_interested';

const INTEREST_STATUS_OPTIONS: { value: InterestStatus; label: string; dots: 1 | 2 | 3 }[] = [
  { value: 'following', label: 'متابعة', dots: 1 },
  { value: 'interested', label: 'مهتم', dots: 2 },
  { value: 'not_interested', label: 'غير مهتم', dots: 3 },
];

function getInterestStatus(lead: Customer): InterestStatus {
  const value = lead.interestStatus;
  return value === 'interested' || value === 'not_interested' ? value : 'following';
}

function getInterestDotsCount(status: InterestStatus): 1 | 2 | 3 {
  return INTEREST_STATUS_OPTIONS.find((o) => o.value === status)?.dots ?? 1;
}

function getInterestLabel(status: InterestStatus): string {
  return INTEREST_STATUS_OPTIONS.find((o) => o.value === status)?.label ?? 'متابعة';
}

function formatRelativeArabicTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(diffMs)) return 'الآن';
  const mins = Math.max(1, Math.floor(diffMs / 60000));
  if (mins < 60) return `منذ ${mins} د`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `منذ ${hours} س`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'أمس';
  if (days < 7) return `منذ ${days} أيام`;
  return formatEgyptDate(iso);
}

function formatTaskTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const today = getTodayISO();
  const datePart = d.toISOString().slice(0, 10);
  const timePart = new Intl.DateTimeFormat('ar-EG', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
  if (datePart === today) return `اليوم · ${timePart}`;
  return formatEgyptDate(iso);
}

function getTaskActionLabel(type: Task['type']): string {
  switch (type) {
    case 'call':
      return 'اتصال';
    case 'send_quote':
    case 'review_quote':
      return 'إرسال عرض';
    case 'whatsapp':
      return 'رسالة متابعة';
    case 'field_visit':
      return 'زيارة ميدانية';
    default:
      return 'متابعة';
  }
}

function getInitials(name: string): string {
  const parts = name.trim().split(' ').filter(Boolean);
  return parts.slice(0, 2).map((p) => p[0]).join('');
}

function InterestDots({
  status,
  interactive,
  onChange,
}: {
  status: InterestStatus;
  interactive?: boolean;
  onChange?: (next: InterestStatus) => void;
}) {
  const filled = getInterestDotsCount(status);

  if (interactive && onChange) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        {INTEREST_STATUS_OPTIONS.map((item) => {
          const active = status === item.value;
          return (
            <button
              key={item.value}
              type="button"
              onClick={() => onChange(item.value)}
              className={`h-9 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
                active
                  ? 'border-[#e02e3d] bg-[#e02e3d]/8 text-[#111111]'
                  : 'border-[#ECECEF] bg-white text-[#6B7280] hover:border-[#D9DADF]'
              }`}
            >
              <span className="inline-flex items-center gap-1" aria-hidden="true">
                {[1, 2, 3].map((idx) => (
                  <span
                    key={idx}
                    className={`w-2 h-2 rounded-full ${
                      idx <= item.dots ? 'bg-[#e02e3d]' : 'bg-[#E5E7EB]'
                    }`}
                  />
                ))}
              </span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <span
      className="inline-flex items-center gap-1"
      title={`حالة المتابعة: ${getInterestLabel(status)}`}
      aria-label={`حالة المتابعة: ${getInterestLabel(status)}`}
    >
      {[1, 2, 3].map((idx) => (
        <span
          key={idx}
          className={`w-2 h-2 rounded-full ${
            idx <= filled ? 'bg-[#e02e3d]' : 'bg-[#E5E7EB]'
          }`}
        />
      ))}
    </span>
  );
}

export function LeadsWorkspaceView({
  onQuickAddLead,
}: {
  onQuickAddLead: () => void;
}) {
  const { currentUser } = useAuth();
  const {
    db,
    setDatabase,
    notify,
    globalSearch,
    selectedCustomerId,
    openCustomerProfile,
    closeCustomerProfile,
  } = useCRM();

  const [filterTab, setFilterTab] = useState<LeadFilterTab>('all');
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(selectedCustomerId);

  // Side panel form state
  const [notesDraft, setNotesDraft] = useState('');
  const [followUpDraft, setFollowUpDraft] = useState('');
  const [pendingLostStatus, setPendingLostStatus] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);
  const [sheetNotice, setSheetNotice] = useState<Customer | null>(null);
  const [lossReasonDraft, setLossReasonDraft] = useState<LossReasonCode>('price_higher');
  const [lossDetailsDraft, setLossDetailsDraft] = useState('');

  useEffect(() => {
    if (selectedCustomerId) {
      setSelectedLeadId(selectedCustomerId);
    }
  }, [selectedCustomerId]);

  const rolePerms = useMemo(() => {
    if (!currentUser) return DEFAULT_ROLE_PERMISSIONS.SALES_REPRESENTATIVE;
    return (
      db.rolePermissions?.[currentUser.role] ??
      DEFAULT_ROLE_PERMISSIONS[currentUser.role]
    );
  }, [db.rolePermissions, currentUser]);

  const userMap = useMemo(() => {
    const map = new Map<string, User>();
    for (const u of db.users) map.set(u.id, u);
    return map;
  }, [db.users]);

  const activeSalesUsers = useMemo(
    () => db.users.filter((u) => u.isActive),
    [db.users]
  );

  // Leads visible to the current user according to live Role Permissions
  const visibleLeads = useMemo(() => {
    if (!currentUser) return [];
    const base = rolePerms.viewAllLeads
      ? db.customers
      : db.customers.filter(
          (c) => !c.assignedRepId || c.assignedRepId === currentUser.id
        );

    return [...base].sort((a, b) => {
      // Unassigned new leads surface first, then newest received
      const aUnassigned = !a.assignedRepId ? 1 : 0;
      const bUnassigned = !b.assignedRepId ? 1 : 0;
      if (aUnassigned !== bUnassigned) return bUnassigned - aUnassigned;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [db.customers, currentUser, rolePerms.viewAllLeads]);

  const filteredLeads = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return visibleLeads.filter((lead) => {
      if (filterTab === 'unassigned' && lead.assignedRepId) return false;
      if (filterTab === 'mine' && lead.assignedRepId !== currentUser?.id) return false;
      if (
        (filterTab === 'following' || filterTab === 'interested' || filterTab === 'not_interested') &&
        getInterestStatus(lead) !== filterTab
      )
        return false;
      if (!q) return true;
      const src = getSourceVisual(lead.source, lead.campaignName).label.toLowerCase();
      return (
        lead.fullName.toLowerCase().includes(q) ||
        lead.companyName.toLowerCase().includes(q) ||
        lead.primaryPhone.includes(q) ||
        lead.region.toLowerCase().includes(q) ||
        src.includes(q)
      );
    });
  }, [visibleLeads, filterTab, globalSearch, currentUser?.id]);

  // Visible Day Tasks
  const dayTasks = useMemo(() => {
    if (!currentUser) return [];
    const visibleLeadIds = new Set(visibleLeads.map((l) => l.id));
    const scoped = db.tasks.filter((t) => {
      if (t.status === 'cancelled') return false;
      if (!visibleLeadIds.has(t.customerId)) return false;
      if (!rolePerms.viewAllLeads && t.assignedUserId !== currentUser.id) return false;
      return true;
    });

    const nowMs = Date.now();
    return [...scoped]
      .sort((a, b) => {
        const aDone = a.status === 'completed' ? 1 : 0;
        const bDone = b.status === 'completed' ? 1 : 0;
        if (aDone !== bDone) return aDone - bDone;
        const aOver = new Date(a.dueDate).getTime() < nowMs ? 0 : 1;
        const bOver = new Date(b.dueDate).getTime() < nowMs ? 0 : 1;
        if (aOver !== bOver) return aOver - bOver;
        return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
      })
      .slice(0, 12);
  }, [db.tasks, visibleLeads, currentUser, rolePerms.viewAllLeads]);

  // 4 Top Stat Chips (computed live from CRM data)
  const stats = useMemo(() => {
    const todayISO = getTodayISO();
    const monthPrefix = todayISO.slice(0, 7);
    const nowMs = Date.now();
    const visibleIds = new Set(visibleLeads.map((l) => l.id));

    const newLeadsCount = visibleLeads.filter(
      (l) => l.stage === 'new' || !l.assignedRepId
    ).length;

    const calledTodayCount = db.activities.filter(
      (a) =>
        a.type === 'call' &&
        visibleIds.has(a.customerId) &&
        a.timestamp.slice(0, 10) === todayISO
    ).length;

    const followUpsDueCount = db.tasks.filter((t) => {
      if (t.status === 'completed' || t.status === 'cancelled') return false;
      if (!visibleIds.has(t.customerId)) return false;
      if (!rolePerms.viewAllLeads && t.assignedUserId !== currentUser?.id) return false;
      const dueMs = new Date(t.dueDate).getTime();
      const dueDay = t.dueDate.slice(0, 10);
      return dueMs < nowMs || dueDay <= todayISO;
    }).length;

    const wonThisMonthCount = visibleLeads.filter((l) => {
      if (l.stage !== 'handed_to_odoo') return false;
      const stamp = l.odooHandover?.handedOverAt ?? l.closedAt ?? l.createdAt;
      return stamp.slice(0, 7) === monthPrefix;
    }).length;

    return {
      newLeadsCount,
      calledTodayCount,
      followUpsDueCount,
      wonThisMonthCount,
    };
  }, [visibleLeads, db.activities, db.tasks, rolePerms.viewAllLeads, currentUser?.id]);

  const selectedLead = useMemo(
    () => db.customers.find((c) => c.id === selectedLeadId) ?? null,
    [db.customers, selectedLeadId]
  );

  // Sync side-panel form fields whenever selected lead changes
  useEffect(() => {
    if (!selectedLead) return;
    setNotesDraft(selectedLead.notes ?? '');
    setFollowUpDraft(
      selectedLead.nextFollowUpAt ? selectedLead.nextFollowUpAt.slice(0, 10) : ''
    );
    setPendingLostStatus(selectedLead.stage === 'lost');
    setLossReasonDraft(selectedLead.lossReason ?? 'price_higher');
    setLossDetailsDraft(selectedLead.lossReasonDetails ?? '');
  }, [selectedLead]);

  const selectedLeadActivities = useMemo(() => {
    if (!selectedLead) return [];
    return db.activities
      .filter((a) => a.customerId === selectedLead.id)
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 5);
  }, [db.activities, selectedLead]);

  if (!currentUser) return null;

  const openPanel = (leadId: string) => {
    setSelectedLeadId(leadId);
    openCustomerProfile(leadId);
  };

  const closePanel = () => {
    setSelectedLeadId(null);
    closeCustomerProfile();
  };

  // Action: Take Lead
  const handleTakeLead = (lead: Customer, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!rolePerms.takeLeads) {
      notify('دورك الحالي لا يملك صلاحية استلام العملاء.', 'error');
      return;
    }
    const now = new Date().toISOString();
    const activity: Activity = {
      id: generateUUID(),
      customerId: lead.id,
      type: 'assigned',
      timestamp: now,
      userId: currentUser.id,
      userName: currentUser.fullName,
      notes: `تم استلام العميل بواسطة ${currentUser.fullName}.`,
      isDemo: true,
    };
    const nextDb = storageService.updateDatabase((state) => ({
      ...state,
      customers: state.customers.map((c) =>
        c.id === lead.id
          ? {
              ...c,
              assignedRepId: currentUser.id,
              stage: c.stage === 'new' ? 'contacted' : c.stage,
              firstContactedAt: c.firstContactedAt ?? now,
              lastContactAt: now,
            }
          : c
      ),
      activities: [activity, ...state.activities],
    }));
    setDatabase(nextDb);
    notify(`تم استلام العميل «${lead.fullName}» وإسناده إليك.`, 'success');
  };

  // Action: Call Lead (logs activity + opens tel:)
  const handleCallLead = (lead: Customer, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!rolePerms.callLeads) {
      notify('دورك الحالي لا يملك صلاحية الاتصال بالعملاء.', 'error');
      return;
    }
    const now = new Date().toISOString();
    const activity: Activity = {
      id: generateUUID(),
      customerId: lead.id,
      type: 'call',
      timestamp: now,
      userId: currentUser.id,
      userName: currentUser.fullName,
      notes: `اتصال مباشر مع ${lead.fullName} (${lead.primaryPhone}).`,
      outcome: 'اتصال مباشر',
      isDemo: true,
    };
    const nextDb = storageService.updateDatabase((state) => ({
      ...state,
      customers: state.customers.map((c) =>
        c.id === lead.id
          ? {
              ...c,
              firstContactedAt: c.firstContactedAt ?? now,
              lastContactAt: now,
              stage: c.stage === 'new' ? 'contacted' : c.stage,
            }
          : c
      ),
      activities: [activity, ...state.activities],
    }));
    setDatabase(nextDb);
    notify(`تم تسجيل اتصال مع ${lead.fullName}.`, 'info');
    window.location.href = toTelUrl(lead.primaryPhone);
  };

  // Action: Toggle Day Task Completion
  const handleToggleTask = (task: Task) => {
    const nextStatus = task.status === 'completed' ? 'new' : 'completed';
    const now = new Date().toISOString();
    const nextDb = storageService.updateDatabase((state) => ({
      ...state,
      tasks: state.tasks.map((t) =>
        t.id === task.id
          ? {
              ...t,
              status: nextStatus,
              completedAt: nextStatus === 'completed' ? now : undefined,
            }
          : t
      ),
    }));
    setDatabase(nextDb);
    notify(
      nextStatus === 'completed' ? 'تم إنجاز المهمة.' : 'تمت إعادة فتح المهمة.',
      'success'
    );
  };

  // Side Panel Updates
  const handleUpdateInterest = (lead: Customer, interestStatus: InterestStatus) => {
    const nextDb = storageService.updateDatabase((state) => ({
      ...state,
      customers: state.customers.map((c) =>
        c.id === lead.id ? { ...c, interestStatus } : c
      ),
    }));
    setDatabase(nextDb);
    notify(`تم تحديث حالة المتابعة إلى «${getInterestLabel(interestStatus)}».`, 'success');
  };

  // Clients that came from «شيت تسجيل العملاء» are owned by the sheet: the app cannot
  // delete them (the sync writes the row back), so they get a message instead of a delete.
  const isSheetClient = (c: Customer) => (c.id || '').startsWith('sheet-');

  // Delete a client: removes it locally and from Firestore, so no cache can revive it.
  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    if (isSheetClient(deleteTarget)) {
      setSheetNotice(deleteTarget);
      setDeleteTarget(null);
      return;
    }
    const label = deleteTarget.fullName || deleteTarget.primaryPhone;
    const nextDb = customerService.deleteCustomer(deleteTarget.id);
    setDatabase(nextDb);
    if (selectedLeadId === deleteTarget.id) {
      setSelectedLeadId(null);
      closeCustomerProfile();
    }
    setDeleteTarget(null);
    notify(`تم حذف العميل «${label}».`, 'success');
  };

  const handleStatusSelect = (lead: Customer, nextStage: PipelineStage) => {
    if (nextStage === 'lost') {
      setPendingLostStatus(true);
      return;
    }
    setPendingLostStatus(false);
    const now = new Date().toISOString();
    const label =
      LEAD_STATUS_OPTIONS.find((o) => o.value === nextStage)?.label ?? nextStage;

    const activity: Activity = {
      id: generateUUID(),
      customerId: lead.id,
      type: 'stage_change',
      timestamp: now,
      userId: currentUser.id,
      userName: currentUser.fullName,
      notes: `تم تحديث حالة العميل إلى «${label}».`,
      isDemo: true,
    };

    const nextDb = storageService.updateDatabase((state) => ({
      ...state,
      customers: state.customers.map((c) =>
        c.id === lead.id
          ? {
              ...c,
              stage: nextStage,
              lossReason: undefined,
              lossReasonDetails: undefined,
              lastContactAt: now,
              firstContactedAt: c.firstContactedAt ?? now,
              closedAt: nextStage === 'handed_to_odoo' ? now : undefined,
              odooHandover:
                nextStage === 'handed_to_odoo'
                  ? {
                      handedOverAt: now,
                      repId: c.assignedRepId ?? currentUser.id,
                      repName: c.assignedRepId
                        ? userMap.get(c.assignedRepId)?.fullName ?? currentUser.fullName
                        : currentUser.fullName,
                      needSummary: 'منتجات مراسي بلس الأسمنتية',
                      quantitySummary: `${c.estimatedQuantity || 0} ${c.estimatedUnit || 'وحدة'}`,
                      region: c.region,
                      sourceLabel: getSourceVisual(c.source, c.campaignName).label,
                      lastContactAt: now,
                      notes: c.notes,
                    }
                  : undefined,
            }
          : c
      ),
      activities: [activity, ...state.activities],
    }));
    setDatabase(nextDb);
    notify(`تم تحديث الحالة إلى «${label}».`, 'success');
  };

  const handleConfirmLost = (lead: Customer) => {
    const now = new Date().toISOString();
    const details = lossDetailsDraft.trim() || LOSS_REASON_LABELS[lossReasonDraft];
    const activity: Activity = {
      id: generateUUID(),
      customerId: lead.id,
      type: 'stage_change',
      timestamp: now,
      userId: currentUser.id,
      userName: currentUser.fullName,
      notes: `تم إغلاق العميل كخاسر — السبب: ${LOSS_REASON_LABELS[lossReasonDraft]} (${details}).`,
      isDemo: true,
    };

    const nextDb = storageService.updateDatabase((state) => ({
      ...state,
      customers: state.customers.map((c) =>
        c.id === lead.id
          ? {
              ...c,
              stage: 'lost',
              lossReason: lossReasonDraft,
              lossReasonDetails: details,
              closedAt: now,
            }
          : c
      ),
      activities: [activity, ...state.activities],
    }));
    setDatabase(nextDb);
    notify('تم تسجيل حالة العميل كخاسر مع سبب الخسارة.', 'info');
  };

  const handleReassignLead = (lead: Customer, newRepId: string) => {
    if (!rolePerms.reassignLeads) {
      notify('ليس لديك صلاحية إعادة إسناد العملاء.', 'error');
      return;
    }
    const targetRep = newRepId ? userMap.get(newRepId) : undefined;
    const now = new Date().toISOString();
    const activity: Activity = {
      id: generateUUID(),
      customerId: lead.id,
      type: 'assigned',
      timestamp: now,
      userId: currentUser.id,
      userName: currentUser.fullName,
      notes: targetRep
        ? `تم إسناد العميل إلى ${targetRep.fullName}.`
        : 'تم إلغاء الإسناد وإعادة العميل لقائمة غير المسند.',
      isDemo: true,
    };
    const nextDb = storageService.updateDatabase((state) => ({
      ...state,
      customers: state.customers.map((c) =>
        c.id === lead.id
          ? { ...c, assignedRepId: newRepId || null }
          : c
      ),
      activities: [activity, ...state.activities],
    }));
    setDatabase(nextDb);
    notify(
      targetRep ? `تم إسناد العميل إلى ${targetRep.fullName}.` : 'تمت إعادة العميل إلى غير مسند.',
      'success'
    );
  };

  const handleSaveNotesAndFollowUp = (lead: Customer) => {
    const now = new Date().toISOString();
    const nextFollowIso = followUpDraft ? new Date(`${followUpDraft}T10:00:00`).toISOString() : undefined;

    const newTask: Task | null = nextFollowIso
      ? {
          id: generateUUID(),
          title: `متابعة ${lead.fullName}`,
          customerId: lead.id,
          type: 'call',
          assignedUserId: lead.assignedRepId ?? currentUser.id,
          createdAt: now,
          dueDate: nextFollowIso,
          priority: lead.priority,
          status: 'new',
          notes: notesDraft.trim() || 'متابعة مجدولة من ملف العميل.',
          isDemo: true,
        }
      : null;

    const nextDb = storageService.updateDatabase((state) => ({
      ...state,
      customers: state.customers.map((c) =>
        c.id === lead.id
          ? {
              ...c,
              notes: notesDraft.trim(),
              nextFollowUpAt: nextFollowIso,
            }
          : c
      ),
      tasks:
        newTask && lead.nextFollowUpAt?.slice(0, 10) !== followUpDraft
          ? [newTask, ...state.tasks]
          : state.tasks,
    }));
    setDatabase(nextDb);
    notify('تم حفظ الملاحظات وموعد المتابعة.', 'success');
  };

  const customerMap = useMemo(() => {
    const m = new Map<string, Customer>();
    for (const c of db.customers) m.set(c.id, c);
    return m;
  }, [db.customers]);

  const statChips = [
    {
      id: 'new',
      label: 'عملاء جدد',
      value: stats.newLeadsCount,
      icon: Users,
      accent: true,
    },
    {
      id: 'called',
      label: 'اتصالات اليوم',
      value: stats.calledTodayCount,
      icon: PhoneCall,
      accent: false,
    },
    {
      id: 'due',
      label: 'متابعات مستحقة',
      value: stats.followUpsDueCount,
      icon: Clock,
      accent: stats.followUpsDueCount > 0,
    },
    {
      id: 'won',
      label: 'صفقات ناجحة هذا الشهر',
      value: stats.wonThisMonthCount,
      icon: CheckCircle2,
      accent: false,
    },
  ];

  const selectedWaUrl = selectedLead
    ? toWhatsAppUrl(
        selectedLead.primaryPhone,
        `مرحباً أستاذ ${selectedLead.fullName}، معك ${currentUser.fullName} من مراسي بلس بخصوص استفسارك.`
      )
    : null;

  return (
    <div className="space-y-6">
      {/* Row of 4 Small Stat Chips */}
      <section aria-label="ملخص اليوم" className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {statChips.map((chip) => {
          const Icon = chip.icon;
          return (
            <div
              key={chip.id}
              className="bg-white border border-[#ECECEF] rounded-[18px] shadow-[0_1px_2px_rgba(17,17,17,0.03),0_4px_12px_rgba(17,17,17,0.02)] px-4 py-3.5 flex items-center gap-3"
            >
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  chip.accent
                    ? 'bg-[#e02e3d]/8 text-[#e02e3d]'
                    : 'bg-[#F6F7F9] text-[#6B7280]'
                }`}
              >
                <Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div
                  className={`text-xl font-mono font-bold tabular-nums leading-none ${
                    chip.accent ? 'text-[#e02e3d]' : 'text-[#111111]'
                  }`}
                >
                  {chip.value}
                </div>
                <div className="mt-1 text-xs text-[#6B7280] truncate">{chip.label}</div>
              </div>
            </div>
          );
        })}
      </section>

      {/* Main Responsive Grid: New Leads + Day Tasks */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* New Leads Section */}
        <section className="lg:col-span-8 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <h1 className="text-lg sm:text-xl font-display font-bold text-[#111111]">
                العملاء الجدد
              </h1>
              <span className="text-xs font-mono font-semibold text-[#6B7280] tabular-nums">
                ({filteredLeads.length})
              </span>
            </div>

            <div className="flex items-center gap-1 bg-white border border-[#ECECEF] p-1 rounded-xl">
              {(
                [
                  { id: 'all', label: 'الكل' },
                  { id: 'following', label: 'متابعة' },
                  { id: 'interested', label: 'مهتم' },
                  { id: 'not_interested', label: 'غير مهتم' },
                  { id: 'unassigned', label: 'غير مسند' },
                  { id: 'mine', label: 'عملائي' },
                ] as { id: LeadFilterTab; label: string }[]
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setFilterTab(t.id)}
                  className={`h-7 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    filterTab === t.id
                      ? 'bg-[#e02e3d] text-white'
                      : 'text-[#6B7280] hover:text-[#111111]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {filteredLeads.length === 0 ? (
            <div className="bg-white border border-[#ECECEF] rounded-[20px] p-10 text-center space-y-3">
              <p className="text-sm font-semibold text-[#111111]">
                لا يوجد عملاء مطابقون للتصفية الحالية
              </p>
              <p className="text-xs text-[#6B7280]">
                جرّب تغيير البحث أو إضافة عميل محتمل جديد.
              </p>
              <button
                type="button"
                onClick={onQuickAddLead}
                className="h-9 px-4 bg-[#e02e3d] hover:bg-[#c82231] text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>إضافة عميل جديد</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredLeads.map((lead) => {
                const { label: sourceLabel, Icon: SourceIcon } = getSourceVisual(
                  lead.source,
                  lead.campaignName
                );
                const assignedUser = lead.assignedRepId
                  ? userMap.get(lead.assignedRepId)
                  : undefined;
                const isSelected = selectedLeadId === lead.id;

                return (
                  <div
                    key={lead.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => openPanel(lead.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openPanel(lead.id);
                      }
                    }}
                    className={`bg-white border rounded-[18px] px-4 py-3.5 sm:px-5 sm:py-4 transition-all cursor-pointer shadow-[0_1px_2px_rgba(17,17,17,0.03),0_4px_14px_rgba(17,17,17,0.02)] hover:border-[#D9DADF] ${
                      isSelected ? 'border-[#e02e3d]' : 'border-[#ECECEF]'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      {/* Lead Info */}
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <span className="text-[15px] font-bold text-[#111111] truncate">
                            {lead.fullName}
                          </span>
                          {lead.companyName && lead.companyName !== lead.fullName && (
                            <span className="text-xs text-[#6B7280] truncate">
                              · {lead.companyName}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-3 text-xs text-[#6B7280]">
                          {/* Source Badge with small icon */}
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#F6F7F9] border border-[#ECECEF] text-[11px] font-medium text-[#111111]">
                            <SourceIcon className="w-3 h-3 text-[#6B7280]" />
                            <span>{sourceLabel}</span>
                          </span>

                          {/* Interest level as 3 dots */}
                          <span className="inline-flex items-center gap-1.5">
                            <InterestDots status={getInterestStatus(lead)} />
                            <span className="text-[11px]">
                              {getInterestLabel(getInterestStatus(lead))}
                            </span>
                          </span>

                          {/* Time received */}
                          <span className="text-[11px] font-mono tabular-nums text-[#6B7280]">
                            {formatRelativeArabicTime(lead.createdAt)}
                          </span>
                        </div>
                      </div>

                      {/* Two Action Controls: Take Lead / Salesperson Avatar + Call Icon */}
                      <div className="flex items-center justify-end gap-2 shrink-0">
                        {!assignedUser ? (
                          rolePerms.takeLeads ? (
                            <button
                              type="button"
                              onClick={(e) => handleTakeLead(lead, e)}
                              className="h-9 px-3.5 bg-[#e02e3d] hover:bg-[#c82231] text-white text-xs font-bold rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                            >
                              استلام العميل
                            </button>
                          ) : (
                            <span className="text-[11px] text-[#6B7280] px-2">
                              غير مسند
                            </span>
                          )
                        ) : (
                          <div
                            title={`المسؤول: ${assignedUser.fullName}`}
                            className="flex items-center gap-2 pl-1"
                          >
                            {assignedUser.avatarUrl ? (
                              <img
                                src={assignedUser.avatarUrl}
                                alt={assignedUser.fullName}
                                referrerPolicy="no-referrer"
                                className="w-8 h-8 rounded-full object-cover border border-[#ECECEF]"
                              />
                            ) : (
                              <div className="w-8 h-8 rounded-full bg-[#F6F7F9] border border-[#ECECEF] text-[#111111] text-[11px] font-bold flex items-center justify-center">
                                {getInitials(assignedUser.fullName)}
                              </div>
                            )}
                            <span className="hidden xl:inline text-xs font-medium text-[#6B7280] max-w-[90px] truncate">
                              {assignedUser.fullName.split(' ')[0]}
                            </span>
                          </div>
                        )}

                        {rolePerms.callLeads && (
                          <button
                            type="button"
                            onClick={(e) => handleCallLead(lead, e)}
                            aria-label={`اتصال بـ ${lead.fullName}`}
                            title={`اتصال: ${lead.primaryPhone}`}
                            className="w-9 h-9 rounded-xl bg-[#F6F7F9] hover:bg-[#e02e3d] border border-[#ECECEF] hover:border-[#e02e3d] text-[#111111] hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                          >
                            <Phone className="w-4 h-4" />
                          </button>
                        )}

                        {isSheetClient(lead) ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSheetNotice(lead);
                            }}
                            aria-label={`مصدر العميل ${lead.fullName || lead.primaryPhone}`}
                            title="العميل مسجّل في شيت تسجيل العملاء"
                            className="w-9 h-9 rounded-xl bg-[#F6F7F9] hover:bg-[#111111] border border-[#ECECEF] hover:border-[#111111] text-[#6B7280] hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                          >
                            <Info className="w-4 h-4" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeleteTarget(lead);
                            }}
                            aria-label={`حذف العميل ${lead.fullName || lead.primaryPhone}`}
                            title="حذف العميل"
                            className="w-9 h-9 rounded-xl bg-[#F6F7F9] hover:bg-[#e02e3d] border border-[#ECECEF] hover:border-[#e02e3d] text-[#6B7280] hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Day Tasks Section (beside on desktop, stacked below on mobile) */}
        <aside className="lg:col-span-4 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-display font-bold text-[#111111]">مهام اليوم</h2>
            <span className="text-xs font-mono text-[#6B7280] tabular-nums">
              {dayTasks.filter((t) => t.status !== 'completed').length} مفتوحة
            </span>
          </div>

          {dayTasks.length === 0 ? (
            <div className="bg-white border border-[#ECECEF] rounded-[18px] p-6 text-center text-xs text-[#6B7280]">
              لا توجد مهام مجدولة حالياً.
            </div>
          ) : (
            <div className="space-y-2.5">
              {dayTasks.map((task) => {
                const lead = customerMap.get(task.customerId);
                const isDone = task.status === 'completed';
                const isOverdue =
                  !isDone && new Date(task.dueDate).getTime() < Date.now();

                return (
                  <div
                    key={task.id}
                    className={`bg-white border rounded-2xl p-3.5 shadow-[0_1px_2px_rgba(17,17,17,0.03)] transition-colors flex items-start gap-3 ${
                      isOverdue
                        ? 'border-[#ECECEF] border-r-[3px] border-r-[#e02e3d]'
                        : 'border-[#ECECEF]'
                    } ${isDone ? 'opacity-60' : ''}`}
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleTask(task)}
                      aria-label={isDone ? 'إعادة فتح المهمة' : 'تحديد كمكتملة'}
                      className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                        isDone
                          ? 'bg-[#e02e3d] border-[#e02e3d] text-white'
                          : 'bg-white border-[#D1D5DB] hover:border-[#e02e3d]'
                      }`}
                    >
                      {isDone && <Check className="w-3.5 h-3.5" />}
                    </button>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-xs font-bold leading-snug ${
                            isDone ? 'line-through text-[#6B7280]' : 'text-[#111111]'
                          }`}
                        >
                          {getTaskActionLabel(task.type)} — {task.title}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        {lead ? (
                          <button
                            type="button"
                            onClick={() => openPanel(lead.id)}
                            className="text-[#6B7280] hover:text-[#e02e3d] font-medium truncate cursor-pointer"
                          >
                            {lead.fullName}
                          </button>
                        ) : (
                          <span className="text-[#6B7280]">—</span>
                        )}

                        <span
                          className={`font-mono tabular-nums shrink-0 ${
                            isOverdue ? 'text-[#e02e3d] font-semibold' : 'text-[#6B7280]'
                          }`}
                        >
                          {isOverdue ? 'متأخرة · ' : ''}
                          {formatTaskTime(task.dueDate)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </aside>
      </div>

      {/* Clean Slide-Over Lead Side Panel */}
      {selectedLead && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`تفاصيل العميل ${selectedLead.fullName}`}
          className="fixed inset-0 z-50 flex justify-end"
        >
          <button
            type="button"
            aria-label="إغلاق اللوحة"
            onClick={closePanel}
            className="fixed inset-0 bg-black/20 backdrop-blur-[1px] cursor-default"
          />

          <div className="relative z-10 w-full max-w-md bg-white h-full border-r border-[#ECECEF] shadow-2xl flex flex-col overflow-hidden">
            {/* Panel Header */}
            <div className="px-6 py-5 border-b border-[#ECECEF] flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-lg font-display font-bold text-[#111111] truncate">
                  {selectedLead.fullName}
                </h2>
                {selectedLead.companyName && (
                  <div className="mt-0.5 text-xs text-[#6B7280] flex items-center gap-1.5 truncate">
                    <Building2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{selectedLead.companyName}</span>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={closePanel}
                aria-label="إغلاق"
                className="p-2 text-[#6B7280] hover:text-[#111111] hover:bg-[#F6F7F9] rounded-xl cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Panel Body */}
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
              {/* Call & WhatsApp Action Buttons */}
              <div className="grid grid-cols-2 gap-2.5">
                {rolePerms.callLeads ? (
                  <button
                    type="button"
                    onClick={() => handleCallLead(selectedLead)}
                    className="h-11 px-4 bg-[#e02e3d] hover:bg-[#c82231] text-white text-xs font-bold rounded-xl inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Phone className="w-4 h-4" />
                    <span>اتصال</span>
                  </button>
                ) : (
                  <div className="h-11 px-3 bg-[#F6F7F9] border border-[#ECECEF] text-[#6B7280] text-xs rounded-xl flex items-center justify-center">
                    الاتصال غير مفعّل
                  </div>
                )}

                {selectedWaUrl ? (
                  <a
                    href={selectedWaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-11 px-4 bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold rounded-xl inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>واتساب</span>
                  </a>
                ) : (
                  <div className="h-11 px-3 bg-[#F6F7F9] border border-[#ECECEF] text-[#6B7280] text-xs rounded-xl flex items-center justify-center">
                    واتساب غير متاح
                  </div>
                )}
              </div>

              {/* Contact Details & Source */}
              <div className="bg-[#F6F7F9] border border-[#ECECEF] rounded-2xl p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#6B7280]">رقم الهاتف</span>
                  <span dir="ltr" className="font-mono font-semibold text-[#111111]">
                    {selectedLead.primaryPhone}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#6B7280]">المصدر</span>
                  <span className="font-semibold text-[#111111]">
                    {getSourceVisual(selectedLead.source, selectedLead.campaignName).label}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#6B7280]">المنطقة</span>
                  <span className="font-semibold text-[#111111]">{selectedLead.region}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#6B7280]">تاريخ الاستلام</span>
                  <span className="font-mono text-[#111111]">
                    {formatEgyptDate(selectedLead.createdAt)}
                  </span>
                </div>
              </div>

              {isSheetClient(selectedLead) ? (
                <button
                  type="button"
                  onClick={() => setSheetNotice(selectedLead)}
                  className="w-full h-10 rounded-xl border border-[#ECECEF] text-[#6B7280] text-xs font-bold hover:bg-[#F6F7F9] transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
                >
                  <Info className="w-4 h-4" />
                  <span>العميل من شيت تسجيل العملاء</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setDeleteTarget(selectedLead)}
                  className="w-full h-10 rounded-xl border border-[#FECACA] text-[#e02e3d] text-xs font-bold hover:bg-[#FEF2F2] transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>حذف العميل</span>
                </button>
              )}

              {/* Assigned Salesperson / Reassign */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-[#111111]">المسؤول عن العميل</label>
                {rolePerms.reassignLeads ? (
                  <select
                    value={selectedLead.assignedRepId ?? ''}
                    onChange={(e) => handleReassignLead(selectedLead, e.target.value)}
                    className="w-full h-10 px-3 text-xs bg-[#F6F7F9] border border-[#ECECEF] rounded-xl text-[#111111] focus:border-[#e02e3d] focus:bg-white focus:outline-none cursor-pointer"
                  >
                    <option value="">— غير مسند —</option>
                    {activeSalesUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.fullName}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="flex items-center justify-between px-3.5 py-2.5 bg-[#F6F7F9] border border-[#ECECEF] rounded-xl text-xs">
                    <span className="font-semibold text-[#111111]">
                      {selectedLead.assignedRepId
                        ? userMap.get(selectedLead.assignedRepId)?.fullName ?? 'غير محدد'
                        : 'غير مسند'}
                    </span>
                    {!selectedLead.assignedRepId && rolePerms.takeLeads && (
                      <button
                        type="button"
                        onClick={() => handleTakeLead(selectedLead)}
                        className="text-xs font-bold text-[#e02e3d] hover:underline cursor-pointer"
                      >
                        استلام الآن
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Interest Level (3 Dots Interactive) */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-[#111111]">حالة المتابعة</div>
                <InterestDots
                  status={getInterestStatus(selectedLead)}
                  interactive
                  onChange={(status) => handleUpdateInterest(selectedLead, status)}
                />
              </div>

              {/* Status Selector */}
              <div className="space-y-2.5">
                <div className="text-xs font-bold text-[#111111]">حالة العميل</div>
                <div className="grid grid-cols-2 gap-2">
                  {LEAD_STATUS_OPTIONS.map((opt) => {
                    const isActive =
                      pendingLostStatus
                        ? opt.value === 'lost'
                        : selectedLead.stage === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => handleStatusSelect(selectedLead, opt.value)}
                        className={`h-9 px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[#e02e3d] border-[#e02e3d] text-white'
                            : 'bg-white border-[#ECECEF] text-[#111111] hover:bg-[#F6F7F9]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                {/* Inline Loss Reason (when Lost is selected) */}
                {pendingLostStatus && (
                  <div className="p-4 rounded-2xl bg-[#FEF2F2] border border-[#FECACA] space-y-3">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#e02e3d]">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>حدد سبب الخسارة</span>
                    </div>
                    <select
                      value={lossReasonDraft}
                      onChange={(e) => setLossReasonDraft(e.target.value as LossReasonCode)}
                      className="w-full h-9 px-3 text-xs bg-white border border-[#FECACA] rounded-xl text-[#111111] focus:outline-none"
                    >
                      {LOSS_REASON_CODES.map((code) => (
                        <option key={code} value={code}>
                          {LOSS_REASON_LABELS[code]}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={lossDetailsDraft}
                      onChange={(e) => setLossDetailsDraft(e.target.value)}
                      placeholder="تفاصيل إضافية (اختياري)..."
                      className="w-full h-9 px-3 text-xs bg-white border border-[#FECACA] rounded-xl text-[#111111] placeholder:text-[#6B7280] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleConfirmLost(selectedLead)}
                      className="w-full h-9 bg-[#e02e3d] hover:bg-[#c82231] text-white text-xs font-bold rounded-xl cursor-pointer"
                    >
                      حفظ كخاسر
                    </button>
                  </div>
                )}
              </div>

              {/* Next Follow-up Date & Notes */}
              <div className="space-y-4">
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-bold text-[#111111] mb-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[#e02e3d]" />
                    <span>تاريخ المتابعة القادم</span>
                  </label>
                  <input
                    type="date"
                    value={followUpDraft}
                    onChange={(e) => setFollowUpDraft(e.target.value)}
                    className="w-full h-10 px-3 text-xs font-mono bg-[#F6F7F9] border border-[#ECECEF] rounded-xl text-[#111111] focus:border-[#e02e3d] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#111111] mb-1.5">
                    ملاحظات
                  </label>
                  <textarea
                    rows={3}
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    placeholder="سجّل تفاصيل التواصل واحتياج العميل..."
                    className="w-full p-3 text-xs bg-[#F6F7F9] border border-[#ECECEF] rounded-xl text-[#111111] placeholder:text-[#6B7280] focus:border-[#e02e3d] focus:bg-white focus:outline-none resize-none"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => handleSaveNotesAndFollowUp(selectedLead)}
                  className="w-full h-10 bg-[#111111] hover:bg-[#262626] text-white text-xs font-bold rounded-xl inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>حفظ الملاحظات والمتابعة</span>
                </button>
              </div>

              {/* Quiet Recent Activity Log */}
              {selectedLeadActivities.length > 0 && (
                <div className="pt-4 border-t border-[#ECECEF] space-y-2.5">
                  <div className="text-xs font-bold text-[#111111]">آخر التحديثات</div>
                  <div className="space-y-2">
                    {selectedLeadActivities.map((act) => (
                      <div
                        key={act.id}
                        className="text-xs text-[#6B7280] bg-[#F6F7F9] rounded-xl px-3 py-2"
                      >
                        <div className="text-[#111111] leading-relaxed">{act.notes}</div>
                        <div className="mt-1 text-[10px] font-mono text-[#6B7280]">
                          {act.userName} · {formatRelativeArabicTime(act.timestamp)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Delete confirmation */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-label="تأكيد حذف العميل"
        >
          <div className="w-full max-w-sm bg-white rounded-2xl border border-[#ECECEF] shadow-[0_18px_50px_rgba(17,17,17,0.18)] p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#e02e3d] flex items-center justify-center shrink-0">
                <Trash2 className="w-4 h-4" />
              </div>
              <div className="space-y-1">
                <div className="text-sm font-bold text-[#111111]">حذف العميل؟</div>
                <p className="text-xs text-[#6B7280] leading-relaxed">
                  سيتم حذف «{deleteTarget.fullName || deleteTarget.primaryPhone}» نهائياً من
                  النظام ولا يمكن الرجوع فيه.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="h-9 px-4 rounded-xl border border-[#ECECEF] text-xs font-bold text-[#111111] hover:bg-[#F6F7F9] transition-colors cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="h-9 px-4 rounded-xl bg-[#e02e3d] hover:bg-[#c82231] text-white text-xs font-bold transition-colors cursor-pointer"
              >
                تأكيد الحذف
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sheet-client notice: the row lives in the sheet, not the app */}
      {sheetNotice && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-label="العميل من شيت تسجيل العملاء"
        >
          <div className="w-full max-w-sm bg-white rounded-2xl border border-[#ECECEF] shadow-[0_18px_50px_rgba(17,17,17,0.18)] p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#F6F7F9] border border-[#ECECEF] text-[#111111] flex items-center justify-center shrink-0">
                <Info className="w-4 h-4" />
              </div>
              <div className="space-y-1">
                <div className="text-sm font-bold text-[#111111]">العميل من شيت تسجيل العملاء</div>
                <p className="text-xs text-[#6B7280] leading-relaxed">
                  «{sheetNotice.fullName || sheetNotice.primaryPhone}» مسجّل في شيت «تسجيل العملاء»،
                  ولا يمكن حذفه من التطبيق. احذف صفه من الشيت نفسه.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={() => setSheetNotice(null)}
                className="h-9 px-4 rounded-xl bg-[#111111] hover:bg-[#000000] text-white text-xs font-bold transition-colors cursor-pointer"
              >
                حسناً
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
