'use client';

import { AlertCircle, CheckCircle2, Loader2, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ConfirmDialog, type ConfirmOptions } from '@/components/csfmmph/ConfirmDialog';
import type { CsfActionResult } from '@/lib/csfmmph/action-result';
import { playSfx, toastSfx } from '@/lib/csfmmph/sfx';

export type { ConfirmOptions };

type ToastKind = 'ok' | 'error';
type ToastItem = { id: number; kind: ToastKind; message: string };

const ToastContext = createContext<((kind: ToastKind, message: string) => void) | null>(null);

export function useCsfToast() {
  return useContext(ToastContext) ?? (() => {});
}

export function CsfToaster({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timers = useRef<number[]>([]);

  const push = useCallback((kind: ToastKind, message: string) => {
    playSfx(toastSfx(kind));
    const id = Date.now() + Math.random();
    setToasts((list) => [...list.slice(-2), { id, kind, message }]);
    const timer = window.setTimeout(() => {
      setToasts((list) => list.filter((item) => item.id !== id));
    }, 4600);
    timers.current.push(timer);
  }, []);

  useEffect(() => () => timers.current.forEach((timer) => window.clearTimeout(timer)), []);

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="csf-toasts" role="status" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={`csf-toast csf-toast--${toast.kind}`}>
            {toast.kind === 'ok'
              ? <CheckCircle2 size={17} aria-hidden />
              : <AlertCircle size={17} aria-hidden />}
            <span>{toast.message}</span>
            <button
              type="button"
              className="csf-toast__close"
              onClick={() => setToasts((list) => list.filter((item) => item.id !== toast.id))}
              aria-label="Fermer"
            >
              <X size={14} aria-hidden />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

type ActionFormProps = Omit<React.ComponentPropsWithoutRef<'form'>, 'action'> & {
  action: (formData: FormData) => Promise<CsfActionResult | void>;
  /** Chemin à ouvrir après succès ; par défaut, le chemin renvoyé par l'action. */
  redirectTo?: string;
  /** Vide les champs après un succès (création, invitation, etc.). */
  resetOnSuccess?: boolean;
  /** Demande une validation explicite avant d'exécuter l'action. */
  confirm?: ConfirmOptions;
};

export function ActionForm({
  action,
  children,
  className,
  redirectTo,
  resetOnSuccess,
  confirm,
  ...rest
}: ActionFormProps) {
  const router = useRouter();
  const notify = useContext(ToastContext);
  const [pending, setPending] = useState(false);
  const [request, setRequest] = useState<FormData | null>(null);
  const confirmedRef = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);

  async function handle(formData: FormData) {
    if (confirm && !confirmedRef.current) {
      setRequest(formData);
      return;
    }
    confirmedRef.current = false;
    setPending(true);
    try {
      const result = (await action(formData)) ?? { ok: true, message: 'Opération enregistrée.' };
      if (notify) notify(result.ok ? 'ok' : 'error', result.message);
      if (result.ok && resetOnSuccess) formRef.current?.reset();
      const target = redirectTo ?? (result.ok ? result.path : undefined);
      const current = `${window.location.pathname}${window.location.search}`;
      if (target && target !== current && target !== window.location.pathname) {
        router.push(target);
      } else if (result.ok) {
        // Rafraîchit la route courante en place : aucun rechargement, le scroll reste.
        router.refresh();
      }
    } catch {
      if (notify) notify('error', 'Action impossible. Réessayez.');
    } finally {
      setPending(false);
    }
  }

  const confirmRequest = () => {
    if (!request) return;
    const data = request;
    setRequest(null);
    confirmedRef.current = true;
    void handle(data);
  };

  return (
    <>
      <form
        ref={formRef}
        action={handle}
        className={className}
        data-csf-action
        data-pending={pending ? 'true' : undefined}
        aria-busy={pending}
        {...rest}
      >
        {pending ? <span className="csf-action-veil" aria-hidden /> : null}
        {children}
      </form>
      {confirm && request ? (
        <ConfirmDialog options={confirm} onConfirm={confirmRequest} onCancel={() => setRequest(null)} />
      ) : null}
    </>
  );
}

/** Bouton d'envoi autonome, utilisable hors ActionForm. */
export function PendingButton({
  pending,
  children,
  className = 'csf-btn csf-btn--gold',
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { pending: boolean }) {
  return (
    <button type="submit" className={className} disabled={pending} {...rest}>
      {pending ? <Loader2 size={16} className="csf-spin" aria-hidden /> : null}
      {children}
    </button>
  );
}
