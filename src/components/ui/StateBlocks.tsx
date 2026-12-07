import React from 'react';
import {AlertCircle, FileQuestion} from 'lucide-react';

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="cut flex flex-col items-start gap-3 px-6 py-10">
      <div className="flex items-center gap-2.5">
        <FileQuestion className="h-4 w-4 text-muted" aria-hidden="true" />
        <h3 className="text-base font-semibold text-ink">{title}</h3>
      </div>
      <p className="max-w-md text-sm text-ink-2">{description}</p>
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  title,
  description,
  errorCode,
  action,
}: {
  title: string;
  description: string;
  errorCode?: string;
  action?: React.ReactNode;
}) {
  return (
    <div role="alert" className="panel-error p-4 text-start">
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-error" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-ink">{title}</h3>
            {errorCode ? <span className="tag">{errorCode}</span> : null}
          </div>
          <p className="mt-1 text-sm leading-relaxed text-ink-2">{description}</p>
          {action ? <div className="mt-3 flex flex-wrap gap-2">{action}</div> : null}
        </div>
      </div>
    </div>
  );
}
