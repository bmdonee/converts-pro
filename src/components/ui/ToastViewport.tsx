'use client';

import React from 'react';
import {AlertCircle, CheckCircle2, Info, X} from 'lucide-react';
import {useAppContext} from '@/components/providers/AppContext';

export function ToastViewport() {
  const {toasts, dismissToast} = useAppContext();

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-label="Notifications"
      className="fixed bottom-4 end-4 z-50 flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0"
    >
      {toasts.map((toast) => {
        const Icon = toast.tone === 'success' ? CheckCircle2 : toast.tone === 'error' ? AlertCircle : Info;
        const iconColor =
          toast.tone === 'success' ? 'text-success' : toast.tone === 'error' ? 'text-error' : 'text-accent';

        return (
          <div
            key={toast.id}
            role="status"
            className="cut flex items-start gap-3 p-3.5 shadow-card"
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-ink">{toast.title}</p>
              {toast.description ? <p className="mt-0.5 text-xs text-ink-2">{toast.description}</p> : null}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label={`Dismiss ${toast.title}`}
              className="key key-ghost key-icon-sm"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
