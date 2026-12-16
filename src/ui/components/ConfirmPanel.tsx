// Reusable in-game confirmation dialog replacing blocked browser confirm()/alert()/prompt()
import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle } from 'lucide-react';
import { Button } from './Button';

export interface ConfirmPanelProps {
  open: boolean;
  title: string;
  body: React.ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone: 'danger' | 'neutral';
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
  /** Optional external disable flag for the confirm action. */
  confirmDisabled?: boolean;
  /** Optional phrase the player must type (e.g. "DELETE") before confirming. */
  requireText?: string;
  /** Optional label shown on the confirm button while onConfirm is running. */
  pendingLabel?: string;
}

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'a[href]',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export const ConfirmPanel: React.FC<ConfirmPanelProps> = ({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel = 'Keep it',
  tone,
  onConfirm,
  onCancel,
  confirmDisabled = false,
  requireText,
  pendingLabel,
}) => {
  const titleId = useId();
  const bodyId = useId();
  const inputId = useId();

  const panelRef = useRef<HTMLDivElement>(null);
  const cancelBtnRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const pendingRef = useRef(false);
  const mountedRef = useRef(true);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  const [isPending, setIsPending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [typedText, setTypedText] = useState('');
  const [completed, setCompleted] = useState(false);

  const isVisible = open && !completed;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Reset transient state whenever the panel opens or switches action
  useEffect(() => {
    if (open) {
      pendingRef.current = false;
      setIsPending(false);
      setErrorMsg(null);
      setTypedText('');
      setCompleted(false);
    }
  }, [open, title, requireText]);

  // Focus cancel button on open, restore previous focus on close
  useEffect(() => {
    if (!isVisible) return;

    if (typeof document !== 'undefined') {
      previousFocusRef.current = document.activeElement as HTMLElement | null;
    }

    // Focus Cancel button immediately so a stray Enter never confirms a destructive action
    const focusCancel = () => {
      cancelBtnRef.current?.focus();
    };
    focusCancel();

    return () => {
      const prev = previousFocusRef.current;
      previousFocusRef.current = null;
      if (prev && typeof prev.focus === 'function' && prev.isConnected !== false) {
        prev.focus();
      }
    };
  }, [isVisible]);

  // Capture-phase keyboard handler: takes Escape before Modal.tsx / LoadGameModal.tsx / App.tsx
  // and traps Tab / Shift+Tab inside the panel.
  useEffect(() => {
    if (!isVisible || typeof window === 'undefined') return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (!pendingRef.current) {
          onCancelRef.current();
        }
        return;
      }

      if (e.key === 'Tab' && panelRef.current) {
        const focusables = Array.from(
          panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
        ).filter((el) => el.tabIndex !== -1 && !(el as HTMLButtonElement).disabled);

        if (focusables.length === 0) {
          e.preventDefault();
          return;
        }

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (!first || !last) {
          e.preventDefault();
          return;
        }
        const active =
          typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
        const insidePanel = active ? panelRef.current.contains(active) : false;

        if (e.shiftKey) {
          if (!insidePanel || active === first) {
            e.preventDefault();
            e.stopPropagation();
            last.focus();
          }
        } else {
          if (!insidePanel || active === last) {
            e.preventDefault();
            e.stopPropagation();
            first.focus();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isVisible]);

  if (!isVisible) return null;

  const textRequirementMet = requireText ? typedText.trim() === requireText : true;
  const isConfirmDisabled = isPending || confirmDisabled || !textRequirementMet;

  const handleConfirmClick = async () => {
    if (pendingRef.current || isConfirmDisabled) return;
    pendingRef.current = true;
    setIsPending(true);
    setErrorMsg(null);

    try {
      await onConfirm();
      if (mountedRef.current) {
        pendingRef.current = false;
        setIsPending(false);
        setCompleted(true);
      }
    } catch (err: unknown) {
      if (mountedRef.current) {
        pendingRef.current = false;
        setIsPending(false);
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Could not complete that action. Try again.';
        setErrorMsg(msg);
      }
    }
  };

  const handleCancelClick = () => {
    if (pendingRef.current) return;
    onCancel();
  };

  const isDanger = tone === 'danger';

  const overlay = (
    <div
      data-testid="confirm-panel-backdrop"
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget && !pendingRef.current) {
          onCancel();
        }
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 11000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(0, 0, 0, 0.72)',
        padding: '16px',
        userSelect: 'none',
      }}
    >
      <div
        ref={panelRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        data-testid="confirm-panel"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(440px, calc(100vw - 32px))',
          maxWidth: '440px',
          maxHeight: 'calc(100vh - 32px)',
          backgroundColor: 'var(--surface, #0D1424)',
          color: 'var(--text, #F3F6FB)',
          border: `1px solid ${isDanger ? 'rgba(229, 62, 62, 0.5)' : 'var(--border, #1E293B)'}`,
          borderRadius: 'var(--radius-m, 10px)',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.85)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '16px 20px',
            backgroundColor: 'var(--surface-2, #0A0F1D)',
            borderBottom: `1px solid ${isDanger ? 'rgba(229, 62, 62, 0.25)' : 'var(--border, #1E293B)'}`,
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
          }}
        >
          {isDanger && (
            <AlertTriangle
              size={20}
              color="var(--danger, #E53E3E)"
              style={{ flexShrink: 0 }}
              aria-hidden="true"
            />
          )}
          <h3
            id={titleId}
            style={{
              margin: 0,
              fontFamily: 'var(--font-head, "Barlow Condensed", sans-serif)',
              fontSize: '22px',
              fontWeight: 700,
              letterSpacing: '0.04em',
              textTransform: 'uppercase',
              color: 'var(--text, #F3F6FB)',
              lineHeight: 1.15,
              overflowWrap: 'anywhere',
              wordBreak: 'break-word',
            }}
          >
            {title}
          </h3>
        </div>

        {/* Body */}
        <div
          id={bodyId}
          style={{
            padding: '18px 20px',
            overflowY: 'auto',
            fontFamily: 'var(--font-body, Inter, sans-serif)',
            fontSize: '14px',
            lineHeight: 1.55,
            color: 'var(--text-dim, #9BA8B8)',
            overflowWrap: 'anywhere',
            wordBreak: 'break-word',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
          }}
        >
          <div>{body}</div>

          {requireText && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '4px' }}>
              <label
                htmlFor={inputId}
                style={{
                  fontSize: '12px',
                  fontWeight: 600,
                  color: 'var(--text, #F3F6FB)',
                  letterSpacing: '0.02em',
                }}
              >
                Type <strong style={{ color: 'var(--danger, #E53E3E)' }}>{requireText}</strong> to
                confirm
              </label>
              <input
                id={inputId}
                type="text"
                autoComplete="off"
                spellCheck={false}
                value={typedText}
                disabled={isPending}
                onChange={(e) => setTypedText(e.target.value)}
                placeholder={requireText}
                data-testid="confirm-panel-input"
                className="confirm-panel-input"
                style={{
                  width: '100%',
                  padding: '9px 12px',
                  backgroundColor: 'var(--bg, #070C18)',
                  color: 'var(--text, #F3F6FB)',
                  border: '1px solid var(--border, #283750)',
                  borderRadius: 'var(--radius-s, 6px)',
                  fontSize: '14px',
                  fontFamily: 'var(--font-body, Inter, sans-serif)',
                  letterSpacing: '0.06em',
                }}
              />
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              data-testid="confirm-panel-error"
              style={{
                padding: '10px 12px',
                backgroundColor: 'rgba(229, 62, 62, 0.14)',
                border: '1px solid rgba(229, 62, 62, 0.5)',
                borderRadius: 'var(--radius-s, 6px)',
                color: '#FEB2B2',
                fontSize: '13px',
                lineHeight: 1.4,
              }}
            >
              {errorMsg}
            </div>
          )}
        </div>

        {/* Actions */}
        <div
          style={{
            padding: '14px 20px',
            backgroundColor: 'var(--surface-2, #0A0F1D)',
            borderTop: '1px solid var(--border, #1E293B)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: '10px',
            flexWrap: 'wrap',
          }}
        >
          <Button
            ref={cancelBtnRef}
            type="button"
            variant="secondary"
            size="m"
            disabled={isPending}
            onClick={handleCancelClick}
            data-testid="confirm-panel-cancel"
            className="confirm-panel-btn"
          >
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant={isDanger ? 'danger' : 'primary'}
            size="m"
            loading={isPending}
            disabled={isConfirmDisabled}
            onClick={handleConfirmClick}
            data-testid="confirm-panel-confirm"
            className="confirm-panel-btn"
          >
            {isPending ? (pendingLabel ?? `${confirmLabel}…`) : confirmLabel}
          </Button>
        </div>
      </div>

      <style>{`
        .confirm-panel-btn:focus,
        .confirm-panel-btn:focus-visible {
          outline: 2px solid var(--accent-text, #00E58F);
          outline-offset: 2px;
        }
        .confirm-panel-input:focus,
        .confirm-panel-input:focus-visible {
          outline: 2px solid var(--accent-text, #00E58F);
          outline-offset: 1px;
          border-color: var(--accent-text, #00E58F);
        }
      `}</style>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(overlay, document.body);
  }
  return overlay;
};
