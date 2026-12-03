import React, { useMemo, useState } from 'react';
import { GripVertical, AlertTriangle, UserCheck, ArrowUpLeft } from 'lucide-react';
import { Customer, LossReasonCode, PipelineStage } from '../types/models';
import { useAuth } from '../context/AuthContext';
import { useCRM } from '../context/CRMContext';
import { customerService } from '../services/customerService';
import { salesService } from '../services/salesService';
import {
  ACTIVE_PIPELINE_STAGES,
  ALL_PIPELINE_STAGES,
  formatEgyptDate,
  LEAD_SOURCE_LABELS,
  LOSS_REASON_LABELS,
  PIPELINE_STAGE_META,
} from '../utils/formatters';

export function PipelineView() {
  const { currentUser } = useAuth();
  const { db, setDb, openCustomerProfile, navigateTo, notify } = useCRM();

  const [draggedCustomerId, setDraggedCustomerId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<PipelineStage | null>(null);
  const [repFilter, setRepFilter] = useState<string>('all');
  const [showLostColumn, setShowLostColumn] = useState(false);

  // Confirmation / Mandatory Loss Reason / Odoo Handover modal state
  const [pendingMove, setPendingMove] = useState<{
    customer: Customer;
    targetStage: PipelineStage;
  } | null>(null);
  const [lossReason, setLossReason] = useState<LossReasonCode>('price_higher');
  const [lossDetails, setLossDetails] = useState('');
  const [handoverNotes, setHandoverNotes] = useState('');

  const accessibleCustomers = useMemo(() => {
    if (!currentUser) return [];
    const list = customerService.getAccessibleCustomers(db, currentUser);
    if (repFilter !== 'all') {
      return list.filter((c) => c.assignedRepId === repFilter);
    }
    return list;
  }, [db, currentUser, repFilter]);

  if (!currentUser) return null;

  const reps = db.users.filter((u) => u.role === 'SALES_REPRESENTATIVE' && u.isActive);
  const handedCount = accessibleCustomers.filter((c) => c.stage === 'handed_to_odoo').length;
  const lostCount = accessibleCustomers.filter((c) => c.stage === 'lost').length;
  const activeCount = accessibleCustomers.filter(
    (c) => c.stage !== 'handed_to_odoo' && c.stage !== 'lost'
  ).length;

  const requestStageMove = (customer: Customer, targetStage: PipelineStage) => {
    if (customer.stage === targetStage) return;

    if (targetStage === 'lost' || targetStage === 'handed_to_odoo') {
      setPendingMove({ customer, targetStage });
      setLossReason('price_higher');
      setLossDetails('');
      setHandoverNotes(customer.notes || '');
      return;
    }

    const res = salesService.changeCustomerStage(
      { customerId: customer.id, newStage: targetStage },
      currentUser
    );
    if (res.error) {
      notify(res.error, 'error');
      return;
    }
    setDb(res.db);
    notify(
      `تم نقل «${customer.companyName}» إلى مرحلة «${PIPELINE_STAGE_META[targetStage].label}».`
    );
  };

  const handleConfirmPendingMove = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingMove) return;

    const res = salesService.changeCustomerStage(
      {
        customerId: pendingMove.customer.id,
        newStage: pendingMove.targetStage,
        lossReason: pendingMove.targetStage === 'lost' ? lossReason : undefined,
        lossReasonDetails: pendingMove.targetStage === 'lost' ? lossDetails : undefined,
        handoverNotes: pendingMove.targetStage === 'handed_to_odoo' ? handoverNotes : undefined,
      },
      currentUser
    );
    if (res.error) {
      notify(res.error, 'error');
      return;
    }
    setDb(res.db);
    if (pendingMove.targetStage === 'handed_to_odoo') {
      notify(
        `تم التعاقد وتحويل «${pendingMove.customer.companyName}» إلى Odoo — أُوقفت المتابعات النشطة تلقائياً.`
      );
    } else {
      notify(
        `تم نقل «${pendingMove.customer.companyName}» إلى «${PIPELINE_STAGE_META[pendingMove.targetStage].label}».`
      );
    }
    setPendingMove(null);
  };

  const renderColumn = (stage: PipelineStage, isLostColumn = false) => {
    const items = accessibleCustomers.filter((c) => c.stage === stage);
    const meta = PIPELINE_STAGE_META[stage];
    const isDropTarget = dragOverStage === stage;

    return (
      <div
        key={stage}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOverStage(stage);
        }}
        onDragLeave={() => setDragOverStage(null)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOverStage(null);
          if (!draggedCustomerId) return;
          const targetCustomer = accessibleCustomers.find((c) => c.id === draggedCustomerId);
          setDraggedCustomerId(null);
          if (targetCustomer) requestStageMove(targetCustomer, stage);
        }}
        className={`w-[260px] shrink-0 rounded-md border flex flex-col max-h-[72vh] transition-colors ${
          isDropTarget
            ? 'border-status-ok-border bg-status-ok-bg'
            : isLostColumn
              ? 'border-status-danger-border bg-status-danger-bg/40'
              : 'border-hairline bg-elevated'
        }`}
      >
        {/* Column Header (Zero Prices) */}
        <div className="px-3.5 py-2.5 border-b border-hairline bg-surface rounded-t-xl flex items-center justify-between gap-2">
          <span className={`text-[13px] font-bold ${meta.textColor}`}>{meta.label}</span>
          <span className="text-[11px] font-mono tabular-nums font-bold bg-elevated text-ink px-2 py-0.5 rounded">
            {items.length}
          </span>
        </div>

        {/* Cards List */}
        <div className="p-2 space-y-2 overflow-y-auto flex-1">
          {items.map((c) => {
            const repName =
              db.users.find((u) => u.id === c.assignedRepId)?.fullName ?? 'غير موزع';
            const prodNames = c.requestedProducts
              .map((pid) => db.products.find((p) => p.id === pid)?.name)
              .filter(Boolean)
              .join('، ');

            return (
              <div
                key={c.id}
                draggable
                onDragStart={() => setDraggedCustomerId(c.id)}
                onDragEnd={() => {
                  setDraggedCustomerId(null);
                  setDragOverStage(null);
                }}
                className="bg-surface border border-hairline hover:border-hairline-strong rounded-lg p-2.5 space-y-2 cursor-grab active:cursor-grabbing"
              >
                <div className="flex items-start justify-between gap-1.5">
                  <button
                    type="button"
                    onClick={() => openCustomerProfile(c.id)}
                    className="text-right min-w-0 cursor-pointer group"
                  >
                    <div className="text-[12px] font-bold text-ink group-hover:text-brand truncate">
                      {c.companyName}
                    </div>
                    <div className="text-[11px] text-ink-secondary truncate">{c.fullName}</div>
                  </button>
                  <GripVertical className="w-3.5 h-3.5 text-ink-muted shrink-0 mt-0.5" />
                </div>

                <div className="text-[11px] text-ink-secondary space-y-0.5">
                  <div className="truncate">{prodNames || 'منتجات أسمنتية'}</div>
                  <div className="flex items-center justify-between gap-2 text-ink-secondary">
                    <span className="font-mono text-ink">
                      {c.estimatedQuantity} {c.estimatedUnit}
                    </span>
                    <span className="truncate">{c.region}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10px] text-ink-muted">
                    <span>{repName}</span>
                    <span>{LEAD_SOURCE_LABELS[c.source]}</span>
                  </div>
                </div>

                {c.nextFollowUpAt && (
                  <div className="text-[10px] text-ink-secondary pt-1 border-t border-hairline">
                    المتابعة القادمة: {formatEgyptDate(c.nextFollowUpAt)}
                  </div>
                )}

                {c.stage === 'lost' && c.lossReason && (
                  <div className="text-[10px] text-status-danger-text bg-status-danger-bg px-2 py-1 rounded">
                    السبب: {LOSS_REASON_LABELS[c.lossReason]}
                  </div>
                )}

                {/* Direct Odoo Handover CTA for quote / negotiation leads */}
                {(c.stage === 'quote' || c.stage === 'negotiation') && (
                  <button
                    type="button"
                    onClick={() => requestStageMove(c, 'handed_to_odoo')}
                    className="w-full h-7 px-2 bg-[#16A34A] hover:bg-[#15803D] text-white text-[11px] font-semibold rounded-md inline-flex items-center justify-center gap-1 cursor-pointer transition-colors"
                  >
                    <UserCheck className="w-3 h-3" />
                    <span>تم التعاقد - تحويل إلى Odoo</span>
                  </button>
                )}

                {/* Quick Stage Mover */}
                <select
                  aria-label={`نقل ${c.fullName} إلى مرحلة`}
                  value={c.stage}
                  onChange={(e) => requestStageMove(c, e.target.value as PipelineStage)}
                  className="w-full h-7 px-2 text-[10px] bg-elevated border border-hairline rounded-md text-ink-secondary cursor-pointer"
                >
                  {ALL_PIPELINE_STAGES.map((st) => (
                    <option key={st} value={st}>
                      نقل إلى: {PIPELINE_STAGE_META[st].label}
                    </option>
                  ))}
                </select>
              </div>
            );
          })}

          {items.length === 0 && (
            <div className="py-8 text-center text-[11px] text-ink-muted">
              اسحب بطاقة عميل هنا
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[18px] font-bold text-ink">
            مسار العملاء المحتملين (Kanban)
          </h2>
          <p className="text-[12px] text-ink-secondary mt-0.5">
            5 مراحل نشطة ({activeCount} عميل) — عند التعاقد يُحوّل العميل إلى Odoo ويخرج من المتابعة النشطة.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigateTo('odoo_handover')}
            className="h-8 px-3 bg-status-ok-bg hover:bg-status-ok-bg border border-status-ok-border text-status-ok-text text-[12px] font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>تم تسليمها إلى Odoo ({handedCount})</span>
            <ArrowUpLeft className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setShowLostColumn((v) => !v)}
            className={`h-8 px-3 text-[12px] font-medium rounded-lg border cursor-pointer ${
              showLostColumn
                ? 'bg-status-danger-bg text-status-danger-text border-status-danger-border'
                : 'bg-surface text-ink-secondary border-hairline hover:bg-hover'
            }`}
          >
            {showLostColumn ? 'إخفاء المرفوض/المفقود' : `عرض المرفوض/المفقود (${lostCount})`}
          </button>

          {currentUser.role !== 'SALES_REPRESENTATIVE' && (
            <select
              aria-label="تصفية حسب المندوب"
              value={repFilter}
              onChange={(e) => setRepFilter(e.target.value)}
              className="h-8 px-2.5 text-[12px] font-medium bg-surface border border-hairline rounded-lg text-ink"
            >
              <option value="all">جميع المندوبين</option>
              {reps.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.fullName}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Horizontal Kanban Board (5 Active Lead Stages + optional Lost column) */}
      <div className="overflow-x-auto pb-3">
        <div className="flex items-start gap-3 min-w-max">
          {ACTIVE_PIPELINE_STAGES.map((stage) => renderColumn(stage, false))}
          {showLostColumn && (
            <>
              <div className="w-px self-stretch bg-hover mx-1" aria-hidden="true" />
              {renderColumn('lost', true)}
            </>
          )}
        </div>
      </div>

      {/* Confirmation Modal for Odoo Handover & Mandatory Loss Reason */}
      {pendingMove && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-black/65" onClick={() => setPendingMove(null)} />
          <form
            onSubmit={handleConfirmPendingMove}
            className="relative z-10 w-full max-w-md bg-surface border border-hairline rounded-lg p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-start gap-2.5">
              {pendingMove.targetStage === 'handed_to_odoo' ? (
                <UserCheck className="w-5 h-5 shrink-0 mt-0.5 text-status-ok-text" />
              ) : (
                <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-status-danger-text" />
              )}
              <div>
                <h3 className="text-[15px] font-bold text-ink">
                  {pendingMove.targetStage === 'handed_to_odoo'
                    ? 'تم التعاقد — تحويل العميل إلى Odoo'
                    : 'نقل العميل إلى المرفوض / المفقود'}
                </h3>
                <p className="text-[12px] text-ink-secondary mt-0.5">
                  {pendingMove.customer.companyName} ({pendingMove.customer.fullName})
                </p>
              </div>
            </div>

            {pendingMove.targetStage === 'handed_to_odoo' ? (
              <div className="space-y-3">
                <p className="text-[12px] text-ink-secondary leading-relaxed bg-status-ok-bg border border-status-ok-border rounded-lg p-3">
                  سيتم حفظ بيانات التسليم وإيقاف جميع المهام وتسلسلات المتابعة النشطة لهذا العميل،
                  وسيخرج من قوائم المتابعة النشطة لينتقل إلى قسم <strong>«تم تسليمها إلى Odoo»</strong> (بدون أسعار).
                </p>
                <div>
                  <label className="block text-[11px] font-semibold text-ink mb-1">
                    ملاحظات التسليم لـ Odoo (اختياري)
                  </label>
                  <textarea
                    rows={3}
                    value={handoverNotes}
                    onChange={(e) => setHandoverNotes(e.target.value)}
                    placeholder="ملخص الاحتياج أو الكمية المتفق عليها أو أي ملاحظة لفريق Odoo..."
                    className="w-full px-3 py-2 text-[12px] border border-hairline rounded-lg"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="block text-[11px] font-semibold text-ink mb-1">
                    سبب الخسارة (إلزامي) *
                  </label>
                  <select
                    value={lossReason}
                    onChange={(e) => setLossReason(e.target.value as LossReasonCode)}
                    className="w-full h-9 px-3 text-[12px] border border-hairline rounded-lg bg-surface"
                  >
                    {(Object.keys(LOSS_REASON_LABELS) as LossReasonCode[]).map((code) => (
                      <option key={code} value={code}>
                        {LOSS_REASON_LABELS[code]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-ink mb-1">
                    شرح تفصيلي لسبب الخسارة (إلزامي) *
                  </label>
                  <textarea
                    rows={3}
                    required
                    minLength={4}
                    value={lossDetails}
                    onChange={(e) => setLossDetails(e.target.value)}
                    placeholder="اكتب السبب الفعلي بالتفصيل..."
                    className="w-full px-3 py-2 text-[12px] border border-hairline rounded-lg"
                  />
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-hairline">
              <button
                type="button"
                onClick={() => setPendingMove(null)}
                className="h-8 px-3.5 bg-surface border border-hairline text-[12px] font-medium rounded-lg cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className={`h-8 px-4 text-white text-[12px] font-bold rounded-lg cursor-pointer ${
                  pendingMove.targetStage === 'handed_to_odoo'
                    ? 'bg-[#16A34A] hover:bg-[#15803D]'
                    : 'bg-brand hover:bg-brand-hover'
                }`}
              >
                {pendingMove.targetStage === 'handed_to_odoo'
                  ? 'تأكيد التحويل إلى Odoo'
                  : 'تأكيد النقل'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
