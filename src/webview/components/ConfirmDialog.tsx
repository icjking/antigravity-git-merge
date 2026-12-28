import React, { useEffect, useId, useRef } from 'react';

export interface ConfirmDialogAction {
  id: string;
  label: string;
  variant?: 'default' | 'primary' | 'danger';
  autoFocus?: boolean;
}

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: React.ReactNode;
  actions: ConfirmDialogAction[];
  onAction: (actionId: string) => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  message,
  actions,
  onAction,
  onCancel,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const programmaticCloseRef = useRef(false);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    if (open && !dialog.open) {
      programmaticCloseRef.current = false;
      dialog.showModal();
    } else if (!open && dialog.open) {
      programmaticCloseRef.current = true;
      dialog.close();
    }
  }, [open]);

  const handleClose = () => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    const wasProgrammatic = programmaticCloseRef.current;
    programmaticCloseRef.current = false;
    const val = dialog.returnValue;
    dialog.returnValue = '';
    if (wasProgrammatic) {
      return;
    }
    if (!val || val === '__cancel__') {
      onCancel();
    } else {
      onAction(val);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="jb-dialog"
      aria-labelledby={titleId}
      onClose={handleClose}
    >
      <h1 id={titleId} className="jb-dialog-header">
        {title}
      </h1>
      <div className="jb-dialog-body">{message}</div>
      <form method="dialog" className="jb-dialog-footer">
        {actions.map((act) => {
          const cls =
            act.variant === 'primary'
              ? 'jb-btn jb-btn-primary'
              : act.variant === 'danger'
                ? 'jb-btn jb-btn-danger'
                : 'jb-btn';
          return (
            <button
              key={act.id}
              type="submit"
              value={act.id}
              className={cls}
              autoFocus={act.autoFocus}
            >
              {act.label}
            </button>
          );
        })}
      </form>
    </dialog>
  );
};
