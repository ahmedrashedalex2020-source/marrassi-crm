import React, { useState } from 'react';
import { X, AlertTriangle } from 'lucide-react';
import { LossReasonCode } from '../../types/models';
import { LOSS_REASON_LABELS } from '../../utils/formatters';

interface LossReasonModalProps {
  isOpen: boolean;
  customerName: string;
  onClose: () => void;
  onConfirm: (reason: LossReasonCode, details: string) => void;
}

const LOSS_CODES: LossReasonCode[] = [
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

export function LossReasonModal({
  isOpen,
  customerName,
  onClose,
  onConfirm,
}: LossReasonModalProps) {
  const [reason, setReason] = useState<LossReasonCode | ''>('');
  const [details, setDetails] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!reason) {
      setError('يجب اختيار سبب الخسارة من القائمة.');
      return;
    }
    if (!details.trim()) {
      setError('يرجى كتابة شرح تفصيلي لسبب خسارة الفرصة (إجباري).');
      return;
    }
    onConfirm(reason, details.trim());
    setReason('');
    setDetails('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="تسجيل سبب خسارة الفرصة"
    >
      <button
        type="button"
        aria-label="إغلاق"
        onClick={onClose}
        className="fixed inset-0 bg-black/65 backdrop-blur-[1px]"
      />
      <div className="relative z-10 w-full max-w-lg bg-surface rounded-lg border border-hairline shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-hairline flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-md bg-status-danger-bg text-status-danger-text flex items-center justify-center">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-display font-extrabold text-ink">
                إغلاق الفرصة كخاسرة (Lost)
              </h2>
              <p className="text-xs text-ink-secondary">{customerName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-1.5 text-ink-secondary hover:text-ink rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <p className="text-xs text-status-danger-text bg-status-danger-bg border border-status-danger-border p-3 rounded-md">
            لا يمكن نقل العميل إلى مرحلة الخسارة دون تحديد سبب واضح وشرح تفصيلي لاستخدامه في تقارير
            الأداء وتحليل Gemini.
          </p>

          <div>
            <label className="block text-xs font-bold text-ink mb-1.5">
              سبب الخسارة (إلزامي) *
            </label>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value as LossReasonCode)}
              className="w-full h-10 px-3 text-sm bg-elevated text-ink border border-hairline rounded-md cursor-pointer focus:border-brand focus:outline-none"
            >
              <option value="">— اختر سبب الخسارة —</option>
              {LOSS_CODES.map((code) => (
                <option key={code} value={code}>
                  {LOSS_REASON_LABELS[code]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-ink mb-1.5">
              شرح تفصيلي لسبب الخسارة (إلزامي) *
            </label>
            <textarea
              rows={3}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="اكتب التفاصيل: السعر المنافس، ظروف النقل، توقيت المشروع، أو ملاحظات العميل..."
              className="w-full px-3.5 py-2.5 text-sm bg-elevated text-ink placeholder:text-ink-muted border border-hairline rounded-md focus:border-brand focus:outline-none resize-none"
            />
          </div>

          {error && (
            <div className="p-2.5 rounded-md bg-status-danger-bg border border-status-danger-border text-xs font-semibold text-status-danger-text">
              {error}
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 bg-elevated border border-hairline hover:border-hairline-strong text-xs font-semibold text-ink-secondary hover:text-ink rounded-md cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              className="h-10 px-5 bg-brand hover:bg-brand-hover text-white text-xs font-bold rounded-md cursor-pointer"
            >
              تأكيد الإغلاق كخاسرة
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
