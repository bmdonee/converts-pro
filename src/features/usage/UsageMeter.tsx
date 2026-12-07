'use client';

import React from 'react';
import Link from 'next/link';
import {useAppContext} from '@/components/providers/AppContext';
import {formatBytes} from '@/lib/tool-validation';

export function UsageMeter({compact = false}: {compact?: boolean}) {
  const {usage, isLoadingSession} = useAppContext();

  if (isLoadingSession && !usage) {
    if (compact) {
      return (
        <span className="chip mono text-muted" aria-hidden="true">
          5 of 5 free today
        </span>
      );
    }
    return (
      <div
        className="cut-sm flex min-h-[38px] items-center justify-between px-3 py-2 text-xs text-muted"
        aria-hidden="true"
      >
        <span>Checking daily free task allowance…</span>
        <span className="hidden sm:inline">Guest session</span>
      </div>
    );
  }

  if (!usage) return null;

  const remaining = Math.max(0, usage.dailyJobsLimit - usage.jobsUsed);

  if (compact) {
    return (
      <Link
        href="/app"
        className="chip mono transition-colors hover:border-rule-2 hover:bg-paper-3"
        title="Daily task allowance"
      >
        {remaining} of {usage.dailyJobsLimit} free today
      </Link>
    );
  }

  return (
    <div className="cut-sm flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs text-ink-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mono font-semibold text-ink">
          {remaining} of {usage.dailyJobsLimit} free daily tasks remaining
        </span>
        <span className="text-rule-2" aria-hidden="true">
          /
        </span>
        <span className="mono">Max {formatBytes(usage.maxFileBytes)} per file</span>
      </div>
      <span className="text-muted">
        {usage.actorType === 'guest' ? 'Guest session active, no account needed' : 'Free registered account'}
      </span>
    </div>
  );
}
