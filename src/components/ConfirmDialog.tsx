import React, { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { ModalSheet } from './ModalSheet';

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
  requireTypeText?: string;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  destructive = false,
  requireTypeText,
}) => {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setTyped('');
      setBusy(false);
    }
  }, [open]);

  const canConfirm = !requireTypeText || typed.trim() === requireTypeText;

  const handleConfirm = async () => {
    if (!canConfirm || busy) return;
    setBusy(true);
    try {
      await onConfirm();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalSheet open={open} onClose={onClose} title={title} maxWidthClass="sm:max-w-md">
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <div
            className={`mt-0.5 w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              destructive
                ? 'bg-rose-500/15 text-rose-400'
                : 'bg-emerald-500/15 text-emerald-400'
            }`}
          >
            <AlertTriangle className="w-5 h-5" />
          </div>
          <p className="text-sm text-slate-300 leading-relaxed">{description}</p>
        </div>

        {requireTypeText && (
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-400">
              Type <span className="font-mono text-white">{requireTypeText}</span> to confirm
            </label>
            <input
              type="text"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={requireTypeText}
              autoComplete="off"
              className="w-full min-h-[44px] rounded-xl bg-[#070D1A] border border-slate-700 px-3.5 text-sm font-mono text-white placeholder:text-slate-600 focus:border-rose-500"
            />
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-medium text-slate-200 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canConfirm || busy}
            onClick={handleConfirm}
            className={`min-h-[44px] px-4 rounded-xl text-sm font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
              destructive
                ? 'bg-rose-600 hover:bg-rose-500 text-white'
                : 'bg-emerald-500 hover:bg-emerald-400 text-[#070D1A]'
            }`}
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </ModalSheet>
  );
};
