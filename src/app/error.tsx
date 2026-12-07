'use client';

import React from 'react';
import {PageContainer} from '@/components/shell/PageContainer';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & {digest?: string};
  reset: () => void;
}) {
  return (
    <PageContainer className="py-16">
      <div className="panel-error mx-auto max-w-lg p-8 text-center">
        <h1 className="text-[length:var(--text-title)] text-ink">Something went wrong</h1>
        <p className="mt-2 text-sm text-ink-2">{error.message || 'An unexpected UI error occurred.'}</p>
        <button type="button" onClick={reset} className="key key-sm key-primary mt-5">
          Try again
        </button>
      </div>
    </PageContainer>
  );
}
